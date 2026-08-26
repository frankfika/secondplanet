import { Global, Module } from '@nestjs/common';
import { AiConfigModule } from '../../modules/ai/ai-config.module';
import { AiModelGatewayModule } from '../../modules/ai-model-gateway/ai-model-gateway.module';
import { AiProviderService } from './ai-provider.service';

@Global()
@Module({
  imports: [AiConfigModule, AiModelGatewayModule],
  providers: [AiProviderService],
  exports: [AiProviderService],
})
export class AiProviderModule {}
