import { signal } from '@angular/core';

/** The CSS tabletop camera, also used by pieces mounted after the last rotation event. */
export const tableViewRotation = signal({ x: 46, y: 0, z: 0 });
