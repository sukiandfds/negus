import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

export async function until(read) {
  for (let i = 0; i < 120; i++) {
    const value = await read();
    if (value) return value;
    await pause(15);
  }
  assert.fail('隔离数据没有到达预期状态');
}
