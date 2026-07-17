import fs from "fs";
import path from "path";

const BUILD_FILES = [".build-cache", "dist"];

function deleteBuildFiles() {
  const end = logging("Build files");
  deleteArrayFiles(BUILD_FILES);
  end();
}

function logging(name: string) {
  console.log(`Removing ${name}...`);
  const start = Date.now();

  return () => {
    const time = Date.now() - start;
    console.log(`Removed in ${time.toLocaleString()}ms`);
  };
}

function deleteArrayFiles(array: string[]) {
  const list = array.map((file) => path.resolve(process.cwd(), file));

  for (const item of list) {
    if (fs.existsSync(item)) fs.unlinkSync(item);
  }
}

deleteBuildFiles();
