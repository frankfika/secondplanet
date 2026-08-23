import { Global, Module } from '@nestjs/common';
import { AiConfigModule } from '../ai/ai-config.module';
import { AiModelGatewayService } from './ai-model-gateway.service';
import {
  AI_MODEL_TRANSPORT,
  HttpAiModelTransport,
} from './ai-model-transport';

@Global()
@Module({
  imports: [AiConfigModule],
  providers: [
    HttpAiModelTransport,
    { provide: AI_MODEL_TRANSPORT, useExisting: HttpAiModelTransport },
    AiModelGatewayService,
  ],
  exports: [AiModelGatewayService, AI_MODEL_TRANSPORT],
})
export class AiModelGatewayModule {}
