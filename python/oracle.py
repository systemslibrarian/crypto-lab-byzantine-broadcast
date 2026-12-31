"""Public constructor."""

from labkit.game import BbGame


def create_game(exercise="oral-three", random_bytes=None):
    """Create one fresh game: you are the traitors."""
    return BbGame(exercise) if random_bytes is None else BbGame(exercise, random_bytes)


__all__ = ["create_game"]
