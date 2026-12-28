// Vitest 5のjsdom環境ではdocumentとlocalStorageが読み取り専用のため、
// `global.document = {...}` でモックできるように代入可能にする
for (const key of ['document', 'localStorage']) {
  Object.defineProperty(globalThis, key, { value: globalThis[key], writable: true, configurable: true });
}
