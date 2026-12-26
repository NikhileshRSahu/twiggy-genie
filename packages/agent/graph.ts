import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { createGenie, type Call, type Memory } from './genie.ts';

const State = Annotation.Root({ message: Annotation<string>, reply: Annotation<string>, memory: Annotation<Memory> });

// One node per turn; the checkpointer saves memory between turns. thread_id is the user id.
export async function createGraph(databaseUrl: string) {
  const saver = PostgresSaver.fromConnString(databaseUrl);
  await saver.setup();
  return {
    async turn(userId: string, message: string, call: Call, parse?: Parameters<typeof createGenie>[1]) {
      const graph = new StateGraph(State).addNode('turn', async (s: typeof State.State) => {
        const memory: Memory = structuredClone(s.memory ?? { avoid: [] });
        return { reply: await createGenie(call, parse, memory)(s.message), memory };
      }).addEdge(START, 'turn').addEdge('turn', END).compile({ checkpointer: saver });
      return (await graph.invoke({ message }, { configurable: { thread_id: userId } })).reply;
    },
    close: () => saver.end(),
  };
}
