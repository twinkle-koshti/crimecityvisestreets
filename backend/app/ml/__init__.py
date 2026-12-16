"""Machine learning support for Crime City: Vice Streets.

Contents:
- ``features``: pre-run feature schema for the mission-outcome model
- ``dataset``: labelled synthetic demo generator + real-run dataset builder
- ``trainer``: model comparison, cross-validation, evaluation, serialization
- ``inference``: probability prediction and adaptive difficulty bands
- ``segmentation``: KMeans player segmentation over real stored runs

The committed model artifact is trained on a clearly labelled SYNTHETIC
demonstration dataset. A real-data path exists (``train_real_model`` /
``train_from_db``) but only runs once enough real gameplay rows exist.
"""
