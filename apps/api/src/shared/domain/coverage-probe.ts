export function probeA(n: number): string {
  if (n > 10) return 'big';
  if (n > 5) return 'medium';
  if (n > 0) return 'small';
  return 'none';
}

export function probeB(n: number): number {
  if (n % 2 === 0) return n / 2;
  if (n % 3 === 0) return n / 3;
  if (n % 5 === 0) return n / 5;
  return n;
}

export function probeC(a: string, b: string): string {
  if (a === b) return 'same';
  if (a < b) return 'less';
  if (a.length > b.length) return 'longer';
  return 'other';
}

export function probeD(items: number[]): number {
  let total = 0;
  for (const item of items) {
    if (item > 100) total += 100;
    else if (item < 0) total -= 1;
    else total += item;
  }
  return total;
}

export function probeE(flag: boolean, other: boolean): string {
  if (flag && other) return 'both';
  if (flag || other) return 'one';
  return 'neither';
}
