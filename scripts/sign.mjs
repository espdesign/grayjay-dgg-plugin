import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function getArgValue(flag) {
  const prefix = `${flag}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

const rootDir = path.resolve(process.cwd());
const outDirArg = getArgValue("--out-dir") || process.env.OUT_DIR || "dist";
const distDir = path.resolve(rootDir, outDirArg);
const relOut = path.relative(rootDir, distDir) || ".";
const scriptPath = path.join(distDir, "script.js");
const configPath = path.join(distDir, "config.json");
const keysDir = path.join(rootDir, "keys");
const privateKeyPath = path.join(keysDir, "private.pem");

function loadOrCreatePrivateKey() {
  const envKey = process.env.SIGNING_PRIVATE_KEY;
  if (envKey && envKey.trim().length > 0) {
    const decoded = envKey.includes("BEGIN")
      ? envKey
      : Buffer.from(envKey, "base64").toString("utf8");
    return crypto.createPrivateKey(decoded);
  }

  if (fs.existsSync(privateKeyPath)) {
    return crypto.createPrivateKey(fs.readFileSync(privateKeyPath, "utf8"));
  }

  fs.mkdirSync(keysDir, { recursive: true });
  const { privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  fs.writeFileSync(privateKeyPath, privateKey, { mode: 0o600 });
  console.log(`Generated new RSA-2048 signing key at ${privateKeyPath} (gitignored).`);
  return crypto.createPrivateKey(privateKey);
}

if (!fs.existsSync(scriptPath) || !fs.existsSync(configPath)) {
  console.error(`Missing ${relOut}/script.js or ${relOut}/config.json. Run \`npm run build\` first.`);
  process.exit(1);
}

const privateKey = loadOrCreatePrivateKey();
const scriptBytes = fs.readFileSync(scriptPath);
const signature = crypto.sign("sha512", scriptBytes, privateKey).toString("base64");
const publicKeyDer = crypto.createPublicKey(privateKey).export({
  type: "spki",
  format: "der",
});
const publicKey = publicKeyDer.toString("base64");

const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
config.scriptSignature = signature;
config.scriptPublicKey = publicKey;
fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n");

console.log(`Signed ${relOut}/script.js and updated ${relOut}/config.json.`);
