package main

import (
	"strings"
	"testing"
)

func TestConfig(t *testing.T) {
	good := `{"version":1,"calls":2,"p":0,"rho":1,"slowMs":250,"quorum":2,"seed":0,"pages":10}`
	if _, err := readConfig(strings.NewReader(good)); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"{}", good + "{}", strings.Repeat(" ", 4096) + good, good[:len(good)-1] + ",\"p\":0}", strings.Replace(good, "\"seed\":0", "\"seed\":null", 1), strings.Replace(good, "\"seed\"", "\"seeds\"", 1), strings.Replace(good, "250", "100", 1)} {
		if _, err := readConfig(strings.NewReader(bad)); err == nil {
			t.Fatal("accepted bad input")
		}
	}
}
