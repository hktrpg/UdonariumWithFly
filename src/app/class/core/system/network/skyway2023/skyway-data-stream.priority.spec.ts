import { PeerContext } from '../peer-context';
import { MessagePack } from '../../util/message-pack';
import { SkyWayDataStream } from './skyway-data-stream';

describe('DataChannel under backpressure', () => {
  it('lets moves pass file fragments and guarantees a bulk fragment every nine sends', async () => {
    const stream = SkyWayDataStream.createSubscription(null, PeerContext.create('receiver'));
    const sent: any[] = [];
    const channel = { readyState: 'open', bufferedAmount: 2 ** 21,
      send(bytes: Uint8Array) { sent.push(MessagePack.decode(bytes)); } };
    Object.assign(stream, { dataChannel: channel });
    stream.peer.isOpen = true;
    stream.send({ priority: false, data: new Uint8Array(48 * 1024) });
    for (let i = 0; i < 24; i++) stream.send({ priority: true, move: i });
    channel.bufferedAmount = 0;
    for (let i = 0; i < 100 && sent.length < 28; i++) await new Promise(resolve => setTimeout(resolve, 10));
    expect(sent.filter(p => p.move !== undefined).map(p => p.move)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(sent[0].move).toBe(0);
    expect(sent[8].index).toBe(0);
    expect(sent.filter(p => p.total).map(p => p.index)).toEqual([0, 1, 2, 3]);
  });
});
