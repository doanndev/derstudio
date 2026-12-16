import { existsSync } from "node:fs";
import { direct, validateProject, pack, unpack } from "./derstu/project.mjs";
import { create } from "./derstu/format.mjs";
import { parseArgs } from "node:util";
const {
  positionals: [cmd, input],
  values,
} = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(
    ["file", "root", "width", "height", "seconds", "fps"].map((k) => [
      k,
      { type: "string" },
    ]),
  ),
});
if (!input) throw Error("Cần tên dự án, đường dẫn tới dự án hoặc tệp .derstu");
switch (cmd) {
  case "create":
    console.log(create(input, values));
    break;
  case "render":
    await direct(input, values.file);
    break;
  case "validate":
    console.log((await validateProject(input)).title);
    break;
  case "pack":
    if (!values.file?.endsWith(".derstu") || existsSync(values.file))
      throw Error("Dùng --file để chọn tên .derstu mới.");
    console.log(await pack(input, values.file));
    break;
  case "unpack":
    if (!values.root) throw Error("Dùng --root để chỉ định thư mục mới.");
    console.log((await unpack(input, values.root)).title);
    break;
  default:
    throw Error("Dùng create, render, validate, pack hoặc unpack");
}
