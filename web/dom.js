// el("p", {className: "dim"}, "text", node, …): a new element. Empty children are skipped.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(child => child || child === 0));
  return node;
}
