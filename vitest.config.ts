import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/lib/billing/calculator.ts',
        'src/lib/domain/workflow.ts',
        'src/lib/domain/booking-policy.ts',
        'src/lib/crypto/aes.ts',
        'src/lib/validators/schemas.ts',
        'src/lib/integrations/payment.ts',
        'src/lib/auth/rate-limit.ts',
        'src/lib/auth/scoped-prisma.ts',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30000,
          hookTimeout: 30000,
          env: {
            NODE_ENV: 'test',
            DATABASE_URL:
              'mysql://linguadesk_user:linguadesk_pass_local_2026@127.0.0.1:3306/linguadesk_test',
            AUTH_SECRET: 'linguadesk_super_secret_jwt_key_change_in_production_2026_uniba',
            AES_256_MASTER_KEY:
              '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
            S3_ENDPOINT: 'http://127.0.0.1:9000',
            S3_BUCKET: 'linguadesk-private',
            S3_ACCESS_KEY: 'linguadesk_minio',
            S3_SECRET_KEY: 'linguadesk_minio_secret_2026',
            S3_REGION: 'us-east-1',
            STRIPE_SECRET_KEY: 'sk_local_mock',
            STRIPE_WEBHOOK_SECRET: 'whsec_local_linguadesk_dev',
            VIDEO_API_PROVIDER: 'mock',
            EMAIL_PROVIDER: 'mock',
            DISABLE_RATE_LIMIT: 'true',
            BOOKING_CANCEL_HOURS_LIMIT: '24',
          },
        },
      },
    ],
  },
});
