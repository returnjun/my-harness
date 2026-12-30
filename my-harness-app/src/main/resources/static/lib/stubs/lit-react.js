// @lit/react 占位模块：createComponent 只需可调用且不抛错（包装 chunk 顶层会执行）。
export function createComponent(options) {
  return { tagName: (options && options.tagName) || '' };
}
export default { createComponent };
