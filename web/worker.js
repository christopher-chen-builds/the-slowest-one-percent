import {simulate} from './model.js';
self.onmessage = ({data}) => {
  const result = simulate(data);
  self.postMessage(result, [result.counts.buffer]);
};
