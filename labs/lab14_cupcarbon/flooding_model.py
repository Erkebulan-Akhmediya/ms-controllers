"""Воспроизведение алгоритма ЛР № 14 (CupCarbon) на Python для проверки и иллюстрации.

100 узлов случайно размещаются на площадке, узлы связаны, если расстояние меньше
радиуса связи. Начальный узел S16 рассылает широковещательный запрос «A 93»,
каждый узел пересылает его один раз и запоминает соседа, от которого запрос пришёл
первым (prev). Узел S93 отвечает сообщением «B x y», которое возвращается по
цепочке prev к S16. Запуск:  python flooding_model.py  (создаёт cupcarbon_route.png)
"""
import math
import random
from collections import deque

N, START, TARGET, RADIUS, SEED = 100, 16, 93, 120.0, 7
W, H = 1000.0, 700.0


def build(seed=SEED):
    rng = random.Random(seed)
    pos = {i: (rng.uniform(0, W), rng.uniform(0, H)) for i in range(1, N + 1)}
    nb = {i: [j for j in pos if j != i and math.dist(pos[i], pos[j]) <= RADIUS] for i in pos}
    return pos, nb


def flood(nb, start, target):
    """Широковещательный поиск (сообщение A) и обратный маршрут (сообщение B)."""
    prev, order, queue, sent_a = {start: None}, [], deque([start]), 0
    while queue:
        u = queue.popleft()
        order.append(u)
        if u == target:
            continue                       # узел-цель помечается и не пересылает A
        sent_a += 1
        for v in nb[u]:
            if v not in prev:
                prev[v] = u
                queue.append(v)
    if target not in prev:
        return None, sent_a, order
    path, v = [], target
    while v is not None:
        path.append(v)
        v = prev[v]
    return path, sent_a, order


def main():
    pos, nb = build()
    path, sent_a, order = flood(nb, START, TARGET)
    if path is None:
        print("сеть несвязна: увеличьте радиус связи")
        return
    print(f"Сообщений A: {sent_a}, сообщений B: {len(path) - 1}, переходов: {len(path) - 1}")
    print("Маршрут B (от S93 к S16):", " -> ".join(f"S{v}" for v in path))
    print("Координаты S93:", tuple(round(c, 1) for c in pos[TARGET]))
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(9, 6.3))
    for i in pos:
        for j in nb[i]:
            if i < j:
                ax.plot(*zip(pos[i], pos[j]), color="0.75", lw=0.5, ls="--")
    for a, b in zip(path, path[1:]):
        ax.annotate("", xy=pos[b], xytext=pos[a], arrowprops=dict(arrowstyle="->", color="red", lw=2))
    for i, (x, y) in pos.items():
        col = "red" if i in path else "tab:orange"
        ax.plot(x, y, "o", color=col, ms=6)
        ax.text(x + 6, y + 6, f"S{i}", fontsize=7, color="purple")
    ax.set_title(f"Поиск узла S{TARGET} из S{START}: маршрут ответа B ({len(path) - 1} переходов)")
    ax.set_aspect("equal")
    ax.axis("off")
    fig.tight_layout()
    fig.savefig("cupcarbon_route.png", dpi=110)


if __name__ == "__main__":
    main()
