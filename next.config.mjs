/** @type {import('next').NextConfig} */
const nextConfig = {
  trailingSlash: false,
  async headers() {
    return [{
      source: "/team-badges/:file",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }];
  }
};

export default nextConfig;
