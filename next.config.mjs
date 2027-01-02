/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/models/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/car-pics/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/car-finder/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
  async redirects() {
    // Links shared before portals moved from /r/<slug> to /<slug>
    return [
      { source: '/r/:slug', destination: '/:slug', permanent: true },
      { source: '/r/:slug/cars/:carId', destination: '/:slug/cars/:carId', permanent: true },
    ];
  },
};
export default nextConfig;
