declare module "exceljs/dist/exceljs.min.js" {
  const browserBuild: typeof import("exceljs");
  export default browserBuild;
}
