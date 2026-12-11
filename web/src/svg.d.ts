declare module "*.svg" {
  const markup: string;
  export default markup;
}

// A package's stylesheet, imported as text by an entry of a folder beside app.js (build.mjs).
declare module "*.css" {
  const text: string;
  export default text;
}
