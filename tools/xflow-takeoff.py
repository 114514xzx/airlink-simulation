"""Build the offline 3U bundle with Python, numpy, h5py and hdf5plugin.
Reads only existing XFlow output and the exported frame / force tables.
"""
import argparse
import base64
import csv
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import h5py
import hdf5plugin  # noqa: F401  registers the LZ4 filter
import numpy as np

CASE = '3U_TAKEOFF_4M'
BODIES = {1: 'UAV_body', 6: 'U2_body', 11: 'U3_body'}
ORIGIN = np.array([1.198, 3.712, 0.])
ASSET = Path(__file__).resolve().parents[1] / 'assets' / 'xflow-4m.json'


def encoded(a, dtype):
    out = np.asarray(a, dtype=dtype)
    if not np.array_equal(out, a):
        raise ValueError(f'loss of precision writing {dtype}')
    return base64.b64encode(out.tobytes()).decode('ascii')


def triangles(path):
    fmt = np.dtype([('normal', '<f4', 3), ('v', '<f4', (3, 3)), ('attr', '<u2')])
    return np.fromfile(path, dtype=fmt, offset=84)['v'].reshape(-1, 3).astype(float)


def group(points, spacing):
    _, ids = np.unique(np.rint(points / spacing).astype(int), axis=0, return_inverse=True)
    ids = ids.reshape(-1)
    return np.array([np.bincount(ids, w) / np.bincount(ids) for w in points.T]).T, ids


def model(folder, files, shifts):
    points = triangles(folder / files[1])
    for m, shift in zip(BODIES, shifts):
        np.testing.assert_allclose(points + shift, triangles(folder / files[m]), atol=2e-6)
    # Weld nearby STL vertices to keep the interactive mesh small. Reuse it
    # across all three positions only after checking the other two STLs.
    vertices, ids = group(points - ORIGIN, .002)
    faces = ids.reshape(-1, 3)
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])]
    faces = faces[np.unique(np.sort(faces, axis=1), axis=0, return_index=True)[1]]
    used, faces = np.unique(faces, return_inverse=True)
    vertices = vertices[used]
    nodes, vertex_node = group(vertices, .018)
    rotors = []
    for m in range(2, 6):
        disk = triangles(folder / files[m]) - ORIGIN
        rotors.append(np.round((disk.max(0)+disk.min(0))/2, 5).tolist())
    mesh = dict(positions=encoded(np.rint(vertices * 10000), '<i2'), indices=encoded(faces, '<u2'),
                vertexNode=encoded(vertex_node, '<u2'), nodeCount=len(nodes), rotors=rotors)
    print(len(vertices), 'vertices', faces.size//3, 'triangles', len(nodes), 'pressure nodes')
    return mesh, nodes


def extract(frame, q):
    """Map surface rows to fluid cells and check body ownership via boundary links."""
    surface = frame['Instantaneous/Surface']
    levels, indices = surface['Level'][:], surface['Index'][:]
    cp = surface['Cp'][:].astype(float)
    pressure = frame['Instantaneous/Volumetric/sp'][:]
    cells = {m: [] for m in BODIES}
    offset = 0
    for j in range(len(frame['Domain'])):
        part = frame[f'Domain/Level_{j}']
        rows = levels == j
        count = len(part['Voxels'])
        if rows.any():
            i = indices[rows]
            assert np.max(i) < count
            p = pressure[offset+i].astype(float)
            np.testing.assert_allclose(p, cp[rows] * q, atol=.002, rtol=.00001)
            links = part['Links'][:]
            mat = links['Material']
            if np.isin(mat, list(BODIES)).any():
                voxels = part['Voxels'][:][i]
                xyz = np.column_stack([voxels[k] for k in 'XYZ']).astype(np.int64)
                pos = part.attrs['Box min'] + (xyz + .5) * part.attrs['Box delta']
                sx, sy, _ = part.attrs['Size'].astype(np.int64)
                key = xyz[:, 0] + sx * (xyz[:, 1] + sy * xyz[:, 2])
                links_key = links['Info idx'].astype(np.int64)
                np.testing.assert_array_equal(np.sort(key), np.unique(links_key))
                for m in BODIES:
                    # Drop cells whose links touch more than one material,
                    # particularly where a fan disc adjoins its motor.
                    own = np.isin(key, links_key[mat == m]) & ~np.isin(key, links_key[mat != m])
                    if own.any():
                        cells[m].append(np.column_stack([pos[own], p[own]]))
        offset += count
    assert offset == len(pressure)
    return [np.vstack(cells[m]) for m in BODIES]


def interpolate(nodes, cells):
    # Inverse squared distance on the four nearest same-body samples.
    x, y, z = [nodes[:, k:k+1] - cells[:, k] for k in range(3)]
    d2 = x*x + y*y + z*z
    nearest = np.argpartition(d2, 3, axis=1)[:, :4]
    weights = 1 / np.maximum(1e-10, np.take_along_axis(d2, nearest, axis=1))
    values = (cells[nearest, 3] * weights).sum(1) / weights.sum(1)
    return values, np.sqrt(d2.min(1).max())


def read_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def build(root, output):
    folder = root / 'Data' / '3U_TAKEOFF_4M_20261217_1814'
    export = root / '3U_完整起飞_导出' / '数据' / CASE
    config = json.loads((folder / 'case.json').read_text(encoding='utf-8-sig'))
    project = ET.parse(folder / f'{CASE}.xfp')
    shapes = {int(s.attrib['id']): s for s in project.iter('Shape') if 'id' in s.attrib}
    assert all(shapes[m].attrib['name'] == name for m, name in BODIES.items())
    files = {m: s.findtext('File') for m, s in shapes.items()}
    wind, vy, vz = config['flow_velocity_m_per_s']
    assert vy == vz == 0
    density = float(project.findtext('.//ReferenceDensityGas'))
    q = .5 * density * wind**2
    shifts = np.array([[u['shift_x_m'], 0., u['shift_z_m']] for u in config['uavs']])
    mesh, nodes = model(folder, files, shifts)
    rows = read_csv(export / '保存帧索引.csv')
    loads = {round(float(r['Time_s']), 5): r for r in read_csv(export / '主体时序.csv')}
    fps = config['output_fps']
    assert len(rows) == 241 and fps == 40
    frames, field = [], []
    max_distance = 0.
    for index, row in enumerate(rows):
        time = round(float(row['Time_s']), 6)
        assert int(row['Frame']) == index and time == index / fps
        assert row['Case'] == CASE and row['Source_file'] == f'xfdata{index:06}.dat.h5'
        force = loads[time]
        data = []
        with h5py.File(folder / CASE / 'data' / row['Source_file'], 'r') as f:
            assert len(f['Instantaneous/Volumetric/sp']) == int(row['Cells'])
            samples = extract(f, q)
        for i, (shift, cells) in enumerate(zip(shifts, samples)):
            name = f'U{i+1}'
            rise = float(row[name+'_rise_m'])
            assert abs(rise - float(force[name+'_rise_m'])) < 1e-7
            cells[:, :3] -= ORIGIN + shift + [0., rise, 0.]
            assert np.all(np.abs(cells[:, :3]) < [.56, .26, .56]) and len(cells) > 300
            value, distance = interpolate(nodes, cells)
            max_distance = max(distance, max_distance)
            p = cells[:, 3]
            data.append(dict(n=len(p), mean=round(p.mean(), 3), low=round(p.min(), 3),
                             high=round(p.max(), 3), fy=round(float(force[name+'_body_Fy_N']), 4)))
            field.append(np.rint(value*10))
        frames.append(dict(t=time, rise=round(rise, 6), stations=data))
        if index % 40 == 0:
            print(index, data, flush=True)
    print('Max distance to nearest cell', max_distance, 'm')
    result = dict(case=CASE, fps=fps, wind=wind, density=density, mesh=mesh, frames=frames,
                  fields=encoded(field, '<i2'), maxDistance=round(float(max_distance), 5))
    output.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False), encoding='utf8')
    print(output.name, output.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path, help='DataCar project directory')
    parser.add_argument('--output', type=Path, default=ASSET)
    args = parser.parse_args()
    build(args.root, args.output)
