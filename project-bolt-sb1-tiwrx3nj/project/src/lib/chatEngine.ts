import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { DEFAULT_MODEL_ID, streamChat } from './openrouter';
import type { ChatMessageRow, Conversation, ChatRole, UiMessage } from './types';

export function useChatEngine(userId: string | undefined, initialModel: string | undefined) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [model, setModel] = useState<string>(initialModel || DEFAULT_MODEL_ID);
  const [generating, setGenerating] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialModel) setModel(initialModel);
  }, [initialModel]);

  const loadConversations = useCallback(async () => {
    if (!userId) return;
    setLoadingConversations(true);
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(200);
    if (!error) setConversations(data ?? []);
    setLoadingConversations(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setConversations([]);
      setActiveId(null);
      setMessages([]);
      setLoadingConversations(false);
      return;
    }
    loadConversations();
  }, [userId, loadConversations]);

  const loadMessages = useCallback(async (conversationId: string) => {
    setLoadingMessages(true);
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(1000);
    if (!error) {
      setMessages(
        (data ?? []).map((row: ChatMessageRow) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          model: row.model,
          createdAt: row.created_at,
        })),
      );
    }
    setLoadingMessages(false);
  }, []);

  const openConversation = useCallback(
    async (conversationId: string) => {
      setActiveId(conversationId);
      setMessages([]);
      await loadMessages(conversationId);
    },
    [loadMessages],
  );

  const newConversation = useCallback(() => {
    setActiveId(null);
    setMessages([]);
  }, []);

  const renameConversation = useCallback(
    async (conversationId: string, title: string) => {
      const trimmed = title.trim().slice(0, 120);
      if (!trimmed) return;
      await supabase.from('conversations').update({ title: trimmed }).eq('id', conversationId);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, title: trimmed } : c)),
      );
    },
    [],
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      await supabase.from('conversations').delete().eq('id', conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeId === conversationId) {
        setActiveId(null);
        setMessages([]);
      }
    },
    [activeId],
  );

  const runGeneration = useCallback(
    async (conversationId: string, history: { role: ChatRole; content: string }[], assistantId: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setGenerating(true);

      let accumulated = '';
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, content: '', pending: true, error: undefined } : m)),
      );

      await streamChat(
        { model, messages: history },
        {
          onToken: (token) => {
            accumulated += token;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m)),
            );
          },
          onDone: () => {
            (async () => {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, pending: false } : m)),
              );
              if (accumulated) {
                await supabase.from('messages').insert({
                  conversation_id: conversationId,
                  role: 'assistant' as ChatRole,
                  content: accumulated,
                  model,
                });
              }
              await supabase
                .from('conversations')
                .update({ updated_at: new Date().toISOString() })
                .eq('id', conversationId);
              setConversations((prev) =>
                [...prev]
                  .map((c) =>
                    c.id === conversationId
                      ? { ...c, updated_at: new Date().toISOString(), model }
                      : c,
                  )
                  .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
              );
              setGenerating(false);
              abortRef.current = null;
            })();
          },
          onError: (message) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, pending: false, error: message, content: accumulated }
                  : m,
              ),
            );
            setGenerating(false);
            abortRef.current = null;
          },
        },
        controller.signal,
      );
    },
    [model],
  );

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
    setMessages((prev) =>
      prev.map((m) => (m.pending ? { ...m, pending: false, error: 'Generation stopped' } : m)),
    );
  }, []);

  const regenerate = useCallback(
    async (assistantMessageId: string) => {
      if (!userId || generating) return;
      const index = messages.findIndex((m) => m.id === assistantMessageId);
      if (index < 0) return;
      const history = messages
        .slice(0, index)
        .filter((m) => m.role !== 'system' && !m.error)
        .map((m) => ({ role: m.role, content: m.content }));
      if (history.length === 0) return;

      await supabase.from('messages').delete().eq('id', assistantMessageId);
      const assistantId = `${assistantMessageId}-regen`;
      setMessages((prev) =>
        prev
          .filter((m) => m.id !== assistantMessageId)
          .concat({
            id: assistantId,
            role: 'assistant',
            content: '',
            model,
            createdAt: new Date().toISOString(),
            pending: true,
          }),
      );
      const activeConversationId = activeId;
      if (!activeConversationId) return;
      await runGeneration(activeConversationId, history, assistantId);
    },
    [activeId, messages, model, userId, generating, runGeneration],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || !userId || generating) return;

      const existingId = activeId;
      let conversationTitle = '';
      let conversationId: string;

      if (existingId) {
        conversationId = existingId;
      } else {
        conversationTitle = content.slice(0, 80) + (content.length > 80 ? '…' : '');
        const { data: conv, error } = await supabase
          .from('conversations')
          .insert({ title: conversationTitle, model })
          .select()
          .single();
        if (error || !conv) return;
        conversationId = conv.id;
        setActiveId(conversationId);
        setConversations((prev) => [conv, ...prev]);
      }

      const userMsg: UiMessage = {
        id: `local-u-${Date.now()}`,
        role: 'user',
        content,
        model: null,
        createdAt: new Date().toISOString(),
      };
      const assistantId = `local-a-${Date.now()}`;
      const assistantMsg: UiMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        model,
        createdAt: new Date().toISOString(),
        pending: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);

      const { data: inserted } = await supabase
        .from('messages')
        .insert({ conversation_id: conversationId, role: 'user' as ChatRole, content })
        .select()
        .single();

      if (inserted) {
        setMessages((prev) =>
          prev.map((m) => (m.id === userMsg.id ? { ...m, id: inserted.id, createdAt: inserted.created_at } : m)),
        );
      }

      const history = [
        ...messages.filter((m) => m.role !== 'system' && !m.error),
        { role: 'user' as ChatRole, content },
      ].map((m) => ({ role: m.role, content: m.content }));

      await runGeneration(conversationId, history, assistantId);
    },
    [activeId, userId, generating, messages, model, runGeneration],
  );

  return {
    conversations,
    activeId,
    messages,
    loadingConversations,
    loadingMessages,
    model,
    setModel,
    generating,
    openConversation,
    newConversation,
    renameConversation,
    deleteConversation,
    sendMessage,
    regenerate,
    stopGeneration,
  };
}
