import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AssistantService } from './assistant.service';
import { AssistantChatDto } from './dto/assistant-chat.dto';

@ApiTags('assistant')
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('chat')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Chat with the staff assistant (Server-Sent Events)',
    description:
      'Streams the answer as SSE events: `token`, `tool`, `citations`, `error`, `done`. ' +
      'The assistant is read-only and never changes an application.',
  })
  async chat(
    @Body() dto: AssistantChatDto,
    @Res() res: Response,
  ): Promise<void> {
    res.status(200);
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    try {
      for await (const event of this.assistant.chat(dto.messages)) {
        res.write(`event: ${event.event}\n`);
        res.write(`data: ${JSON.stringify(event.data)}\n\n`);
      }
    } catch {
      res.write('event: error\n');
      res.write(`data: ${JSON.stringify({ message: 'stream failed' })}\n\n`);
    } finally {
      res.end();
    }
  }
}
