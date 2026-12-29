// The VHF radio panel: frequencies on a 25 kHz grid from 118.000 to 136.975 MHz.
// Outer knob: MHz. Inner knob: kHz in 25 kHz steps. Values are strings like "133.300".
const MIN_MHZ = 118;
const SPAN = 19; // 118 to 136 inclusive

export const formatFreq = (f) => Number(f).toFixed(3);

export function tune(freq, knob, dir) {
  const f = Number(freq);
  let mhz = Math.floor(f + 1e-6);
  let khz = Math.round(((f - mhz) * 1000) / 25) * 25;
  if (knob === 'outer') mhz = MIN_MHZ + ((((mhz - MIN_MHZ + dir) % SPAN) + SPAN) % SPAN);
  else khz = (((khz + dir * 25) % 1000) + 1000) % 1000;
  return formatFreq(mhz + khz / 1000);
}
