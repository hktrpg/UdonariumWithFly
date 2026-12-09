import { EventSystem } from '../system';
import { SynchronizeTask } from './synchronize-task';

describe('synchronization task lifecycle', () => {
  it('releases each completed request from the index used for inbound object events', () => {
    spyOn(EventSystem, 'call');
    const index = (SynchronizeTask as unknown as { tasksMap: Map<string, unknown> }).tasksMap;
    for (let i = 0; i < 500; i++) {
      const id = 'finished-' + i;
      const task = SynchronizeTask.create('peer', [{ identifier: id, version: 1, holderIds: ['peer'], ttl: 2 }]);
      const finished = jasmine.createSpy('finished');
      task.onfinish = finished;
      EventSystem.trigger({ eventName: 'UPDATE_GAME_OBJECT', sendFrom: 'peer', data: { identifier: id } });
      expect(finished).toHaveBeenCalledTimes(1);
      expect(index.has(id)).toBeFalse();
    }
  });
});
