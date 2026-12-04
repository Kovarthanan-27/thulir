export interface ParsedRosterEntry {
  rollNo: number | null;
  name: string;
}

/**
 * Parses lines like:
 *   "1, Priya"
 *   "2. Arun Kumar"
 *   "3 - Meena"
 *   "Priya"
 * Skips common CSV header rows ("roll,name").
 */
export function parseRosterText(raw: string): ParsedRosterEntry[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const out: ParsedRosterEntry[] = [];
  for (const line of lines) {
    if (/^(roll(\s*no)?|s\.?\s*no|id)\s*[,;\t]/i.test(line)) continue;
    const match = line.match(/^(\d{1,4})\s*[,.\-;\t]\s*(.+)$/);
    if (match) {
      const name = match[2].replace(/^["']|["']$/g, '').trim();
      if (name) out.push({ rollNo: Number(match[1]), name });
    } else {
      const name = line.replace(/^["']|["']$/g, '').trim();
      if (name) out.push({ rollNo: null, name });
    }
  }
  return out;
}
