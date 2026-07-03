import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 项目路径含中文目录（.../AI项目/chainlens），且同级还有好几个别的项目各自的
  // package.json。Turbopack 有时会沿目录往上找错 workspace root，一旦猜错就报
  // "couldn't find the Next.js package"。这里显式钉死 root，不再让它猜。
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;
