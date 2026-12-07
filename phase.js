// Absolute clip time, so loop boundaries and speed changes cannot lose a contact.
export function crossedContacts(previous, current, duration, markers, offset = 0) {
  if (!(duration > 0) || current <= previous || current - previous > duration * 4) return [];
  const found = [];
  for (const marker of markers) {
    const phase = ((marker.phase + offset) % 1 + 1) % 1;
    const first = Math.floor(previous / duration - phase) + 1;
    const last = Math.floor(current / duration - phase);
    for (let cycle = first; cycle <= last; cycle++) {
      const time = (cycle + phase) * duration;
      if (time > previous && time <= current) found.push({ ...marker, time });
    }
  }
  return found.sort((a, b) => a.time - b.time);
}
