/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // standalone-сборка нужна для Docker-образа (см. frontend/Dockerfile)
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Локальная сборка Scratch (scratch-gui) требует изолированного контекста
        // для WebGL/SharedArrayBuffer. TurboWarp-embed эти заголовки не требует,
        // поэтому они вешаются только на /scratch.
        source: "/scratch/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
    ];
  },
};

export default nextConfig;
