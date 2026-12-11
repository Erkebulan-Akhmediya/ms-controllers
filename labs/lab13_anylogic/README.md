# ЛР 13. Цифровой счётчик в AnyLogic (DCounter)

Модель из методических указаний: генератор тактовых импульсов и три
десятичных разряда, соединённых каскадом через порты. Ниже приведены
параметры модели и код для практических вопросов ЛР 13.

## Базовая модель

| Класс | Элементы | Код |
|---|---|---|
| `Gen` | параметр `frequency` (double, 2), событие `event` (Timeout, Cyclic, период `1/frequency`), порт `tick` | действие события: `tick.send(new Object());` |
| `Counter` | параметр `n` (int, 0), порты `tick`, `overflow` | порт `tick`, *On receive*: `if (n != 9) { n++; } else { n = 0; overflow.send(msg); }` |
| `Model` | `gen`, `counter0`, `counter1`, `counter2`, бегунок `frequency` 0,5–50 | связи: `gen.tick → counter0.tick`, `counter0.overflow → counter1.tick`, `counter1.overflow → counter2.tick` |

В презентации `Counter`: чёрный прямоугольник 60×100 и жёлтый текст
SansSerif 72, у текста динамическое свойство *Text* = `"" + n`.
В презентации `Gen`: жёлтый прямоугольник 80×100 с красной рамкой и ломаная
в виде импульса.

## Модификации

Все фрагменты вводятся в соответствующие поля свойств AnyLogic.
`get_Model()` — ссылка на корневой объект `Model` (так он назван в методических указаниях), её генерирует AnyLogic.

### 1. Начало счёта с произвольного числа
`Model`: параметр `start` (int, например 123). *Model → On startup*:
```java
counter0.n = start % 10;
counter1.n = start / 10 % 10;
counter2.n = start / 100 % 10;
```

### 2. Переменная со значением счётчика
`Model`: переменная `int value`. В `Counter` в конец кода *On receive* порта `tick`:
```java
get_Model().value = get_Model().counter2.n * 100 + get_Model().counter1.n * 10 + get_Model().counter0.n;
```
Значение можно наблюдать в окне переменной или выводить на график (Time Plot).

### 3, 12. Счёт на убывание (с заданного числа)
`Counter`, порт `tick`, *On receive* (заём в старший разряд):
```java
if (n != 0) { n--; } else { n = 9; overflow.send(msg); }
```
Начальное число задаётся как в п. 1. Остановка на нуле, если нужна:
`if (get_Model().value == 0) get_Model().gen.event.reset();`
(в `Counter`, сразу после обновления `value`, см. п. 2).

### 4. Чётные и нечётные цифры разным цветом
Текст в `Counter`, *Color* (динамическое): `n % 2 == 0 ? yellow : cyan`.

### 5, 8. Второй счётчик каждого 7-го (каждого чётного) импульса
Новый класс `Divider`: параметр `k` (int), переменная `int cnt`, порты `in`, `out`.
Порт `in`, *On receive*:
```java
if (++cnt == k) { cnt = 0; out.send(msg); }
```
В `Model`: `divider` (k = 7 для п. 5, k = 2 для п. 8), `gen.tick → divider.in`,
`divider.out → counterB0.tick → counterB1 → counterB2`. Выходной порт генератора
соединён сразу с двумя портами, поэтому сообщение получают оба счётчика.

### 6. Мигание цифр с частотой, задаваемой бегунком
`Model`: переменная `double blinkFreq = 1` и бегунок 0,5–10 Гц, связанный с ней.
Текст в `Counter`, *Visible* (динамическое):
```java
((int) (time() * 2 * get_Model().blinkFreq)) % 2 == 0
```

### 7. Красный фон при нуле, синий при остальных значениях
Прямоугольник в `Counter`, *Fill color*: `n == 0 ? red : blue`.

### 9, 10. Шестнадцатеричный и двоичный счётчики параллельно десятичному
`Counter`: параметр `base` (int, 10). *On receive*:
```java
if (n < base - 1) { n++; } else { n = 0; overflow.send(msg); }
```
Текст: `Integer.toString(n, base).toUpperCase()`.
В `Model`: `counterH0..H2` с `base = 16` и `counterBin0..7` с `base = 2`,
у первого разряда каждой цепочки вход соединён с `gen.tick`.

### 11. Мигание изображения импульса синхронно с тиками
`Gen`: переменная `double lastTick = -1`. Действие события:
```java
lastTick = time();
tick.send(new Object());
```
Ломаная импульса, *Line color*: `time() - lastTick < 0.5 / frequency ? red : gray`.

### 13. Тики в случайные моменты времени
Событие `event`: *Trigger type = Rate*, *Rate* = `frequency`.
Тогда интервалы между тиками распределены экспоненциально, а средняя частота
равна `frequency`. Другой вариант: Timeout/Cyclic с периодом
`uniform(0.5, 1.5) / frequency`. Выражение периода вычисляется заново
при каждом срабатывании события.

### 14. Своя цветовая метка для каждой цифры
Текст в `Counter`, *Color*: `java.awt.Color.getHSBColor(n / 10.0f, 0.9f, 1.0f)`.

### 18. Ещё один разряд
Новый экземпляр `counter3 : Counter` слева от `counter2`, связь
`counter2.overflow → counter3.tick`. В п. 2 добавляется слагаемое `counter3.n * 1000`.

### 19. Второй счётчик от того же генератора
Экземпляры `counterB0..B2`, связи `gen.tick → counterB0.tick`,
`counterB0.overflow → counterB1.tick`, `counterB1.overflow → counterB2.tick`.
