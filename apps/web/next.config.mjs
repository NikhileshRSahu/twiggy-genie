export default { compress: false, // keeps the event stream unbuffered
  rewrites: async () => [{ source: '/api/:path*', destination: `${process.env.BACKEND_URL ?? 'http://localhost:3001'}/api/:path*` }] };
