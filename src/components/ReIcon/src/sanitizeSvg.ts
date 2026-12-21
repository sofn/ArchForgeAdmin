const ALLOWED_SVG_TAGS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "title",
  "desc",
  "symbol"
]);

const ALLOWED_SVG_ATTRS = new Set([
  "viewbox",
  "xmlns",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-opacity",
  "stroke-miterlimit",
  "opacity",
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "transform",
  "class",
  "id",
  "offset",
  "stop-color",
  "stop-opacity",
  "clip-path",
  "clip-rule",
  "mask",
  "preserveaspectratio",
  "aria-hidden",
  "role",
  "focusable",
  "color",
  "gradientunits",
  "gradienttransform",
  "spreadmethod"
]);

const UNSAFE_ATTR_VALUE_RE = /(javascript:|vbscript:|data:|expression\s*\()/i;
const EXTERNAL_URL_FUNC_RE = /url\s*\(\s*['"]?\s*(?!#)/i;

function isSafeAttr(name: string, value: string, isRootSvg: boolean): boolean {
  const lower = name.toLowerCase();
  if (isRootSvg && (lower === "width" || lower === "height")) {
    return false;
  }
  if (lower.startsWith("on") || !ALLOWED_SVG_ATTRS.has(lower)) {
    return false;
  }
  if (UNSAFE_ATTR_VALUE_RE.test(value) || EXTERNAL_URL_FUNC_RE.test(value)) {
    return false;
  }
  return true;
}

function sanitizeNode(
  source: Element,
  doc: XMLDocument,
  isRoot: boolean
): Element | null {
  const tag = source.localName.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tag)) {
    return null;
  }
  const target = doc.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const attr of Array.from(source.attributes)) {
    if (isSafeAttr(attr.name, attr.value, isRoot && tag === "svg")) {
      target.setAttribute(attr.name, attr.value);
    }
  }
  for (const child of Array.from(source.children)) {
    const cleanChild = sanitizeNode(child, doc, false);
    if (cleanChild) {
      target.appendChild(cleanChild);
    }
  }
  return target;
}

/**
 * Parses and strictly allowlist-sanitizes raw SVG icon markup before injecting
 * into `innerHTML`, blocking scripts, event handlers, foreignObject, external
 * resource references, and unsafe URI schemes.
 */
export function sanitizeSvg(raw: string): string {
  if (
    typeof DOMParser === "undefined" ||
    typeof XMLSerializer === "undefined"
  ) {
    return "";
  }
  const parsed = new DOMParser().parseFromString(raw, "image/svg+xml");
  if (parsed.getElementsByTagName("parsererror").length > 0) {
    return "";
  }
  const root = parsed.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg") {
    return "";
  }
  const outDoc = parsed.implementation.createDocument(
    "http://www.w3.org/2000/svg",
    "svg",
    null
  );
  const cleanRoot = sanitizeNode(root, outDoc, true);
  if (!cleanRoot) {
    return "";
  }
  return new XMLSerializer().serializeToString(cleanRoot);
}
