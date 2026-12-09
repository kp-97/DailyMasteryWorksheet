import fs from "node:fs";

const version = (process.argv[2] ?? process.env.RELEASE_VERSION ?? "").replace(
  /^v/,
  ""
);

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(
    `Usage: node scripts/stamp-version.mjs <semver> (received: "${version}")`
  );
  process.exit(1);
}

const updated = [];

// 1. package.json
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
pkg.version = version;
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
updated.push("package.json");

// 2. package-lock.json
if (fs.existsSync("package-lock.json")) {
  const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
  lock.version = version;
  if (lock.packages && lock.packages[""]) {
    lock.packages[""].version = version;
  }
  fs.writeFileSync("package-lock.json", JSON.stringify(lock, null, 2) + "\n");
  updated.push("package-lock.json");
}

// 3. src-tauri/tauri.conf.json
const tauri = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8"));
tauri.version = version;
fs.writeFileSync(
  "src-tauri/tauri.conf.json",
  JSON.stringify(tauri, null, 2) + "\n"
);
updated.push("src-tauri/tauri.conf.json");

// 4. Cargo.toml ([workspace.package] version)
const cargo = fs.readFileSync("Cargo.toml", "utf8");
const updatedCargo = cargo.replace(
  /(\[workspace\.package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
  `$1${version}$2`
);
if (updatedCargo === cargo && !cargo.includes(`version = "${version}"`)) {
  console.error("Failed to update [workspace.package] version in Cargo.toml");
  process.exit(1);
}
fs.writeFileSync("Cargo.toml", updatedCargo);
updated.push("Cargo.toml");

// 5. Cargo.lock (workspace crates)
if (fs.existsSync("Cargo.lock")) {
  const cargoLock = fs.readFileSync("Cargo.lock", "utf8");
  const updatedCargoLock = cargoLock.replace(
    /(name = "(?:dmw-core|dmw-latex|dmw-mcp|dmw-tauri)"\r?\nversion = ")[^"]+(")/g,
    `$1${version}$2`
  );
  fs.writeFileSync("Cargo.lock", updatedCargoLock);
  updated.push("Cargo.lock");
}

// 6. src/App.tsx (FALLBACK_VERSION)
if (fs.existsSync("src/App.tsx")) {
  const appTsx = fs.readFileSync("src/App.tsx", "utf8");
  const updatedAppTsx = appTsx.replace(
    /(const FALLBACK_VERSION = ")[^"]+(")/,
    `$1${version}$2`
  );
  fs.writeFileSync("src/App.tsx", updatedAppTsx);
  updated.push("src/App.tsx");
}

console.log(`Stamped version ${version} into: ${updated.join(", ")}`);
