import React from 'react';
import { ChatThread as Thread } from '@wag/ui-mobile';
import { resolveMediaUrl } from '../lib/api';

export { ChatBones, ChatComposer, pickChatPhoto, useChat } from '@wag/ui-mobile';
export type { Chat, ChatMsg } from '@wag/ui-mobile';

export const ChatThread = (props: Omit<React.ComponentProps<typeof Thread>, 'mediaUrl'>) => <Thread {...props} mediaUrl={resolveMediaUrl} />;
