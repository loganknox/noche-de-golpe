"""The cut: (clip, first second used, length in beats, zoom punch). 128 BPM."""
BEAT = 60 / 128
CUT = [
    ('city', .3, 5), ('convoy', .2, 3), ('crew', .8, 4.5), ('drill', .6, 3.5),                                    # 0-16
    ('vault', 1.5, 4), ('cash', 1.0, 2.5), ('smash', .7, 1.5), ('sirens', .55, 4),                                # 16-28
    ('copside', .4, 2), ('shotgun', 1.64, 2), ('smg', .4, 2), ('shootout', .6, 2), ('hud1', .5, 4), ('boom', .8, 4), ('chase2', .2, 4),  # 28-48
    ('arrest', .3, 3.5), ('loot', .9, 4.5),                                                                      # 48-56
    ('chase', .3, 4), ('hud2', .6, 4), ('drift', .45, 3), ('top', .8, 3), ('chase2', 2.4, 2),                      # 56-72
    ('copside', 2.0, 1), ('shootout', 2.2, 1), ('smg', 2.0, 1), ('chase', 3.0, 1), ('shotgun', 2.0, 1), ('cash', 1.5, 1), ('sirens', 1.35, 1),  # 72-79
    ('boom', .8, 1),                                                                                          # 79-80
    ('hero', .4, 14),                                                                                           # 80-94
]
# (first beat, beats, css class, words). A word lands on each beat fraction given.
TITLES = [
    (1, 3.6, 'low', [('ESTA', 0), ('NOCHE', .5)]),
    (8.5, 3.4, 'low', [('HAY UN', 0), ('GOLPE', 1)]),
    (20, 3.8, 'rob', [('LLENA', 0), ('LA BOLSA', .5)]),
    (24.5, 3.5, 'cop', [('LLEGA', 0), ('LA POLICÍA', .5)]),
    (44, 4, 'rob', [('Y AHORA', 0), ('HUYE', 1)]),
    (48.25, 3.1, 'cop right', [('O TE PILLAN', 0)]),
    (51.75, 3.5, 'rob', [('O TE HACES RICO', 0)]),
    (64, 5.5, 'vs', [('LADRONES', 0), ('CONTRA', 1), ('POLICÍAS', 2)]),
    (72, 6.8, 'big', [('8 JUGADORES', 0), ('1 CÁMARA', 2), ('SIN PLAN B', 4)]),
    (80, 14, 'logo', []),
]
