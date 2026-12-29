// The flight's heartbeat. Chrome slows timers in a hidden, silent tab to about one a
// minute, but not in a worker: this one wakes the page every 100 ms all the same.
setInterval(() => postMessage(0), 100);
