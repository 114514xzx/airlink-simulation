"""Precompute yaw increments on the takeoff STL nodes. Only needs NumPy."""
import argparse
import base64
import csv
import json
from pathlib import Path
import zipfile

import numpy as np

ASSETS = Path(__file__).resolve().parents[1] / 'assets'
ANGLES = [0, 30, 60, 90]


def read(path):
    with path.open(encoding='utf-8-sig', newline='') as file:
        return list(csv.DictReader(file))


def array(data, dtype):
    return np.frombuffer(base64.b64decode(data), dtype=dtype)


def pack(values, dtype):
    out = np.asarray(values, dtype=dtype)
    np.testing.assert_array_equal(out, values)
    return base64.b64encode(out.tobytes()).decode('ascii')


def near(target, points, count):
    # Work in chunks for the finer grid on U1.
    result = []
    for start in range(0, len(target), 100):
        q = target[start:start+100]
        d2 = sum((q[:, k:k+1] - points[:, k])**2 for k in range(3))
        ix = np.argpartition(d2, count-1, axis=1)[:, :count]
        weights = 1 / np.maximum(1e-14, np.take_along_axis(d2, ix, axis=1))
        result.append((ix, weights / weights.sum(1, keepdims=True)))
    return tuple(np.vstack(v) for v in zip(*result))


def export(root, dest):
    directory = root / '3U_固定工况_导出' / '数据'
    config = {row['case']: row for row in read(directory / '工况参数.csv')}
    probes = read(directory / '探针坐标.csv')
    model = json.loads((ASSETS / 'xflow-4m.json').read_text(encoding='utf8'))
    mesh = model['mesh']
    v = array(mesh['positions'], '<i2').reshape(-1, 3) / 10000
    node = array(mesh['vertexNode'], '<u2')
    nodes = np.array([np.bincount(node, x) / np.bincount(node) for x in v.T]).T
    assert len(nodes) == mesh['nodeCount']
    # The source includes fan and body surface neighbourhoods. Only query
    # at STL body nodes. Do not transfer forces or absolute inlet pressure.
    cases = []
    with zipfile.ZipFile(directory / '四帧_切片与近壁压力CSV.zip') as z:
        for angle in ANGLES:
            name = f'3U_{angle}'
            c = config[name]
            assert float(c['angle_from_X_deg']) == angle
            assert float(c['geometry_scale']) == .1
            assert float(c['U1_U2_span_m']) == float(c['front_to_rear_dx_m']) == .24
            speed = float(c['inlet_speed_m_s'])
            q = float(c['rho_kg_m3']) * speed**2 / 2
            assert abs(speed - model['wind']) < .00001
            assert float(c['rho_kg_m3']) == model['density']
            ref = [r for r in probes if r['case'] == name and r['probe'].endswith('_upper')]
            assert [r['probe'] for r in ref] == ['U1_upper', 'U2_upper', 'U3_upper']
            y = float(c['roof_y_model_m']) + float(c['initial_clearance_model_m']) - v[:, 1].min()*.1
            positions = [nodes*.1 + [float(r['x_model_m']), y, float(r['z_model_m'])] for r in ref]
            frames = []
            for frame in range(4, 8):
                with z.open(f'{name}/frame{frame:02d}_UAV_surface.csv') as src:
                    header = src.readline().decode().strip().split(',')
                    assert header[0] == 'uav_number' and header[7:] == ['Cp', 'Cp_times_qref_Pa']
                    cells = np.loadtxt(src, delimiter=',')
                np.testing.assert_allclose(cells[:, 7]*q, cells[:, 8], rtol=1e-7, atol=1e-6)
                values = []
                for i, xyz in enumerate(positions):
                    rows = cells[cells[:, 0] == i+1]
                    assert len(rows) > 1000 and np.isfinite(rows).all()
                    ix, weights = near(xyz, rows[:, 1:4], 4)
                    assert np.linalg.norm(rows[ix, 1:4]-xyz[:, None], axis=2).min(1).max() < .016
                    values.append((rows[ix, 7] * weights).sum(1))
                frames.append(values)
            avg = np.mean(frames, axis=0)
            print(name, '4-frame node Cp', avg.mean(axis=1).round(5), flush=True)
            cases.append(avg)
    # Static layout: left front, right front, rear centre. Transfer only
    # differences from 0 degrees. Fit per-node affine dependence on X and Z
    # in the two-row frame, then evaluate at centre front, left/right rear.
    left, right, rear = np.moveaxis(np.array(cases) - cases[0], 1, 0)
    lateral = (left-right)/2
    increments = np.stack([(left+right)/2, rear+lateral, rear-lateral], axis=1)
    assert not increments[0].any()
    def mirror(signs):
        return pack(near(nodes * signs, nodes, 1)[0].ravel(), '<u2')
    data = dict(angles=ANGLES, seconds=[.8, 1., 1.2, 1.4], nodes=len(nodes), scale=1000,
                delta=pack(np.rint(increments[1:]*1000), '<i2'),
                flipZ=mirror([1, 1, -1]), flipX=mirror([-1, 1, 1]))
    dest.write_text(json.dumps(data, separators=(',', ':')), encoding='utf8')
    print(dest.name, dest.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path, help='DataCar project directory')
    parser.add_argument('--output', type=Path, default=ASSETS / 'xflow-wind.json')
    args = parser.parse_args()
    export(args.root, args.output)
