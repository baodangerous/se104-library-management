import { postgres } from '../../database/postgres';
import { createChatRepository } from './repository';
import { interpretWithGemini } from './gemini';
import { createChatService } from './service';
import { createChatRouter } from './router';

export const chatbotRouter = createChatRouter(createChatService(
  createChatRepository(postgres), { interpret: interpretWithGemini },
));
