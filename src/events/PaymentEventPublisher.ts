import amqp from 'amqplib';
import { Payment } from '../models/Payment';

export enum PaymentEventType {
  PAYMENT_CREATED = 'payment.created',
  PAYMENT_PROCESSED = 'payment.processed',
  PAYMENT_COMPLETED = 'payment.completed',
  PAYMENT_FAILED = 'payment.failed',
  PAYMENT_CANCELLED = 'payment.cancelled',
}

export interface PaymentEvent {
  type: PaymentEventType;
  timestamp: Date;
  payload: Payment;
  metadata: {
    correlationId: string;
    source: string;
  };
}

export class PaymentEventPublisher {
  // Using 'any' to avoid amqplib type version mismatches
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private connection: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private channel: any = null;
  private readonly exchangeName = 'payment.events';
  private readonly rabbitmqUrl: string;

  constructor(rabbitmqUrl?: string) {
    this.rabbitmqUrl = rabbitmqUrl || process.env.RABBITMQ_URL || 'amqp://localhost:5672';
  }

  async connect(): Promise<void> {
    try {
      this.connection = await amqp.connect(this.rabbitmqUrl);
      this.channel = await this.connection.createChannel();
      await this.channel.assertExchange(this.exchangeName, 'topic', { durable: true });
      console.log('Connected to RabbitMQ');
    } catch (error) {
      console.error('Failed to connect to RabbitMQ:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.channel) {
        await this.channel.close();
      }
      if (this.connection) {
        await this.connection.close();
      }
      console.log('Disconnected from RabbitMQ');
    } catch (error) {
      console.error('Error disconnecting from RabbitMQ:', error);
    }
  }

  async publish(eventType: PaymentEventType, payment: Payment, correlationId: string): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitMQ channel not initialized. Call connect() first.');
    }

    const event: PaymentEvent = {
      type: eventType,
      timestamp: new Date(),
      payload: payment,
      metadata: {
        correlationId,
        source: 'payment-service',
      },
    };

    const routingKey = eventType;
    const message = Buffer.from(JSON.stringify(event));

    this.channel.publish(this.exchangeName, routingKey, message, {
      persistent: true,
      contentType: 'application/json',
    });

    console.log(`Published event: ${eventType} for payment ${payment.id}`);
  }

  async publishPaymentCreated(payment: Payment, correlationId: string): Promise<void> {
    await this.publish(PaymentEventType.PAYMENT_CREATED, payment, correlationId);
  }

  async publishPaymentCompleted(payment: Payment, correlationId: string): Promise<void> {
    await this.publish(PaymentEventType.PAYMENT_COMPLETED, payment, correlationId);
  }

  async publishPaymentFailed(payment: Payment, correlationId: string): Promise<void> {
    await this.publish(PaymentEventType.PAYMENT_FAILED, payment, correlationId);
  }
}

export const paymentEventPublisher = new PaymentEventPublisher();
