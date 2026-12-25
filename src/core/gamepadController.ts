export type GamepadAction =
  | 'interact' // A / Cross (0)
  | 'cancel'   // B / Circle (1)
  | 'stealth'  // X / Square (2)
  | 'menu'     // Y / Triangle (3)
  | 'sprint'   // LB (4)
  | 'map'      // RB (5)
  | 'pause';   // Start (9)

export interface GamepadSnapshot {
  connected: boolean;
  padName: string;
  moveX: number; // -1..1
  moveY: number; // -1..1
  pressed: Record<GamepadAction, boolean>;
  justPressed: Record<GamepadAction, boolean>;
}

const DEFAULT_BINDINGS: Record<GamepadAction, number> = {
  interact: 0,
  cancel: 1,
  stealth: 2,
  menu: 3,
  sprint: 4,
  map: 5,
  pause: 9,
};

export class GamepadController {
  deadzone = 0.22;
  bindings: Record<GamepadAction, number> = { ...DEFAULT_BINDINGS };

  // Virtual joystick vector (from JoyStickBattleControl touch/mouse widget)
  virtualMoveX = 0;
  virtualMoveY = 0;
  private virtualPressed: Partial<Record<GamepadAction, boolean>> = {};
  private prevPressed: Record<GamepadAction, boolean> = {
    interact: false,
    cancel: false,
    stealth: false,
    menu: false,
    sprint: false,
    map: false,
    pause: false,
  };

  setVirtualStick(dx: number, dy: number): void {
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      this.virtualMoveX = dx / mag;
      this.virtualMoveY = dy / mag;
    } else {
      this.virtualMoveX = Math.abs(dx) < 0.08 ? 0 : dx;
      this.virtualMoveY = Math.abs(dy) < 0.08 ? 0 : dy;
    }
  }

  setVirtualButton(action: GamepadAction, down: boolean): void {
    this.virtualPressed[action] = down;
  }

  poll(): GamepadSnapshot {
    let moveX = this.virtualMoveX;
    let moveY = this.virtualMoveY;
    let connected = false;
    let padName = '';

    const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
      ? navigator.getGamepads()
      : [];

    const activePad = Array.from(pads).find((p) => p && p.connected) ?? null;

    const pressed: Record<GamepadAction, boolean> = {
      interact: Boolean(this.virtualPressed.interact),
      cancel: Boolean(this.virtualPressed.cancel),
      stealth: Boolean(this.virtualPressed.stealth),
      menu: Boolean(this.virtualPressed.menu),
      sprint: Boolean(this.virtualPressed.sprint),
      map: Boolean(this.virtualPressed.map),
      pause: Boolean(this.virtualPressed.pause),
    };

    if (activePad) {
      connected = true;
      padName = activePad.id;

      const ax = activePad.axes[0] ?? 0;
      const ay = activePad.axes[1] ?? 0;
      if (Math.hypot(ax, ay) >= this.deadzone) {
        moveX = ax;
        moveY = ay;
      }

      // D-pad fallback (buttons 12..15)
      const up = activePad.buttons[12]?.pressed;
      const down = activePad.buttons[13]?.pressed;
      const left = activePad.buttons[14]?.pressed;
      const right = activePad.buttons[15]?.pressed;
      if (left) moveX = -1;
      else if (right) moveX = 1;
      if (up) moveY = -1;
      else if (down) moveY = 1;

      for (const action of Object.keys(this.bindings) as GamepadAction[]) {
        const btnIdx = this.bindings[action];
        if (activePad.buttons[btnIdx]?.pressed) {
          pressed[action] = true;
        }
      }
    }

    const justPressed: Record<GamepadAction, boolean> = {
      interact: pressed.interact && !this.prevPressed.interact,
      cancel: pressed.cancel && !this.prevPressed.cancel,
      stealth: pressed.stealth && !this.prevPressed.stealth,
      menu: pressed.menu && !this.prevPressed.menu,
      sprint: pressed.sprint && !this.prevPressed.sprint,
      map: pressed.map && !this.prevPressed.map,
      pause: pressed.pause && !this.prevPressed.pause,
    };

    this.prevPressed = { ...pressed };

    return {
      connected,
      padName,
      moveX,
      moveY,
      pressed,
      justPressed,
    };
  }
}
