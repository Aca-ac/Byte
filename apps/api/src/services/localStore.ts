export interface LocalStore<Value> extends Iterable<[string, Value]> {
  get(key: string): Value | undefined;
  set(key: string, value: Value): void;
  read(key: string): { value: Value; version: number } | undefined;
  compareAndSwap(key: string, expectedVersion: number, value: Value): boolean;
  delete(key: string): boolean;
  values(): IterableIterator<Value>;
  clear(): void;
}

export class InMemoryStore<Value> implements LocalStore<Value> {
  private records = new Map<string, { value: Value; version: number }>();
  private revision = 0;
  get(key: string): Value | undefined {
    return this.records.get(key)?.value;
  }
  set(key: string, value: Value): void {
    this.records.set(key, { value, version: ++this.revision });
  }
  read(key: string): { value: Value; version: number } | undefined {
    const entry = this.records.get(key);
    return entry
      ? { value: structuredClone(entry.value), version: entry.version }
      : undefined;
  }
  compareAndSwap(key: string, expectedVersion: number, value: Value): boolean {
    if (this.records.get(key)?.version !== expectedVersion) return false;
    this.set(key, value);
    return true;
  }
  delete(key: string): boolean {
    return this.records.delete(key);
  }
  *values(): IterableIterator<Value> {
    for (const entry of this.records.values()) yield entry.value;
  }
  *[Symbol.iterator](): IterableIterator<[string, Value]> {
    for (const [key, entry] of this.records) yield [key, entry.value];
  }
  clear(): void {
    this.records.clear();
  }
}
