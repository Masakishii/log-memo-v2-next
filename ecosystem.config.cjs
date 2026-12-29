module.exports = {
  apps: [
    {
      name: 'log-memo-v2-next',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -H 127.0.0.1 -p 3013',
      cwd: __dirname,
      env: {
        NODE_ENV: 'production',
        PORT: 3013,
        STORE: 'postgres',
      },
    },
  ],
};
