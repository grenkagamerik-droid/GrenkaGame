/** Пиктограммы ролей для эмблемы над полосой ОЗ (было буквами «Т/С/У/М/П/Б»).
 *  Рисуются векторно на 2D-canvas — одинаково в 3D-спрайте (arena3d) и в 2D-фолбэке (engine). */

export type RoleIcon = 'shield' | 'sword' | 'arrow' | 'dagger' | 'spark' | 'plus' | 'star';

export function roleIcon(role: string): RoleIcon {
  switch (role) {
    case 'Танк':
      return 'shield';
    case 'Боец':
      return 'sword';
    case 'Стрелок':
      return 'arrow';
    case 'Убийца':
      return 'dagger';
    case 'Маг':
      return 'spark';
    case 'Поддержка':
      return 'plus';
    case 'Босс':
      return 'star';
    default:
      return 'star';
  }
}

/** Рисует белую пиктограмму роли с центром (cx, cy) и радиусом r. */
export function drawRoleIcon(
  g: CanvasRenderingContext2D,
  icon: RoleIcon,
  cx: number,
  cy: number,
  r: number
): void {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#ffffff';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.scale(r, r);

  const poly = (pts: number[][]) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fill();
  };

  switch (icon) {
    case 'shield': {
      g.beginPath();
      g.moveTo(-0.62, -0.72);
      g.lineTo(0.62, -0.72);
      g.lineTo(0.62, 0.02);
      g.quadraticCurveTo(0.58, 0.62, 0, 0.86);
      g.quadraticCurveTo(-0.58, 0.62, -0.62, 0.02);
      g.closePath();
      g.lineWidth = 0.2;
      g.stroke();
      // вертикальный гребень щита
      g.beginPath();
      g.moveTo(0, -0.72);
      g.lineTo(0, 0.86);
      g.lineWidth = 0.14;
      g.stroke();
      break;
    }
    case 'sword': {
      poly([
        [0, -0.86],
        [0.17, -0.58],
        [0.17, 0.24],
        [-0.17, 0.24],
        [-0.17, -0.58],
      ]);
      poly([
        [-0.56, 0.24],
        [0.56, 0.24],
        [0.56, 0.42],
        [-0.56, 0.42],
      ]);
      poly([
        [-0.12, 0.42],
        [0.12, 0.42],
        [0.12, 0.74],
        [0, 0.9],
        [-0.12, 0.74],
      ]);
      break;
    }
    case 'arrow': {
      g.rotate(-Math.PI / 4);
      // наконечник
      poly([
        [0, -0.88],
        [0.34, -0.34],
        [-0.34, -0.34],
      ]);
      // древко
      poly([
        [-0.1, -0.36],
        [0.1, -0.36],
        [0.1, 0.78],
        [-0.1, 0.78],
      ]);
      // оперение
      poly([
        [-0.38, 0.5],
        [-0.1, 0.34],
        [-0.1, 0.86],
      ]);
      poly([
        [0.38, 0.5],
        [0.1, 0.34],
        [0.1, 0.86],
      ]);
      break;
    }
    case 'dagger': {
      g.rotate(Math.PI / 4);
      poly([
        [0, -0.88],
        [0.24, -0.46],
        [0.16, 0.12],
        [-0.16, 0.12],
        [-0.24, -0.46],
      ]);
      poly([
        [-0.46, 0.12],
        [0.46, 0.12],
        [0.46, 0.3],
        [-0.46, 0.3],
      ]);
      poly([
        [-0.13, 0.3],
        [0.13, 0.3],
        [0.13, 0.7],
        [-0.13, 0.7],
      ]);
      break;
    }
    case 'spark': {
      g.beginPath();
      const spikes = 4;
      for (let i = 0; i < spikes * 2; i++) {
        const a = (Math.PI / spikes) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? 0.88 : 0.3;
        const x = Math.cos(a) * rad;
        const y = Math.sin(a) * rad;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
      break;
    }
    case 'plus': {
      poly([
        [-0.24, -0.78],
        [0.24, -0.78],
        [0.24, -0.24],
        [0.78, -0.24],
        [0.78, 0.24],
        [0.24, 0.24],
        [0.24, 0.78],
        [-0.24, 0.78],
        [-0.24, 0.24],
        [-0.78, 0.24],
        [-0.78, -0.24],
        [-0.24, -0.24],
      ]);
      break;
    }
    case 'star':
    default: {
      g.beginPath();
      const spikes = 5;
      for (let i = 0; i < spikes * 2; i++) {
        const a = (Math.PI / spikes) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? 0.86 : 0.38;
        const x = Math.cos(a) * rad;
        const y = Math.sin(a) * rad;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
      break;
    }
  }
  g.restore();
}
