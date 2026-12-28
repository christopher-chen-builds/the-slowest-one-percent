// Command tail reads a versioned JSON configuration and prints one run.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"

	"github.com/christopher-chen-builds/the-slowest-one-percent/engine"
)

func readConfig(input io.Reader) (engine.Config, error) {
	var c engine.Config
	data, err := io.ReadAll(io.LimitReader(input, 4097))
	if err != nil {
		return c, err
	}
	if len(data) > 4096 {
		return c, errors.New("config exceeds 4096 bytes")
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	tok, err := dec.Token()
	if err != nil || tok != json.Delim('{') {
		return c, errors.New("expected a JSON object")
	}
	fields := map[string]any{"version": &c.Version, "calls": &c.Calls, "p": &c.P, "rho": &c.Rho, "slowMs": &c.Slow, "quorum": &c.Quorum, "seed": &c.Seed, "pages": &c.Pages}
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return c, err
		}
		name, ok := key.(string)
		if !ok || fields[name] == nil {
			return c, errors.New("unknown or duplicate field")
		}
		var value json.RawMessage
		if dec.Decode(&value) != nil || string(value) == "null" || json.Unmarshal(value, fields[name]) != nil {
			return c, fmt.Errorf("invalid %s", name)
		}
		delete(fields, name)
	}
	if _, err := dec.Token(); err != nil || len(fields) > 0 || dec.Decode(&tok) != io.EOF {
		return c, errors.New("incomplete or malformed config")
	}
	return c, c.Validate()
}
func run() error {
	path := flag.String("config", "example.json", "version 1 JSON file")
	page := flag.Int("page", 1, "one-based trace index")
	flag.Parse()
	if flag.NArg() != 0 {
		return errors.New("unexpected argument")
	}
	f, err := os.Open(*path)
	if err != nil {
		return err
	}
	defer f.Close()
	c, err := readConfig(f)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	result, err := engine.Run(ctx, c, *page)
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(result)
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
