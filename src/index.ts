import express from 'express';
import routes from './routes';
import { paymentEventPublisher } from './events/PaymentEventPublisher';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Health check endpoint
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'payment-service' });
});

// API routes
app.use('/api', routes);

// Error handling middleware
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
  });
});

// Start server
async function start(): Promise<void> {
  // Try to connect to RabbitMQ, but don't fail if unavailable
  try {
    await paymentEventPublisher.connect();
    console.log('✅ RabbitMQ connected');
  } catch (error) {
    console.warn('⚠️  RabbitMQ not available - running in standalone mode');
    console.warn('   Events will not be published');
  }

  app.listen(PORT, () => {
    console.log(`💰 Payment Service running on port ${PORT}`);
    console.log(`   Health: http://localhost:${PORT}/health`);
    console.log(`   API:    http://localhost:${PORT}/api/payments`);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('Received SIGTERM, shutting down...');
    try {
      await paymentEventPublisher.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    process.exit(0);
  });
}

start();
