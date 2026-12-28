/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        // The site moved from crossover-terminal.vercel.app. `permanent: true`
        // is a 308, so method and body are kept; path and query carry over
        // (Next.js appends the original query string to the destination).
        source: "/:path*",
        has: [{ type: "host", value: "crossover-terminal.vercel.app" }],
        destination: "https://marketview-terminal.vercel.app/:path*",
        permanent: true,
      },
    ];
  },
};
module.exports = nextConfig;
