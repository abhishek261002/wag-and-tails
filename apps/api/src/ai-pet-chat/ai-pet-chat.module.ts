import { Module } from '@nestjs/common';
import { AiPetChatService } from './ai-pet-chat.service.js';
import { AiPetChatController } from './ai-pet-chat.controller.js';
import { FilesModule } from '../files/files.module.js';
import { SupportModule } from '../support/support.module.js';

@Module({
  imports: [FilesModule, SupportModule],
  providers: [AiPetChatService],
  controllers: [AiPetChatController],
})
export class AiPetChatModule {}
