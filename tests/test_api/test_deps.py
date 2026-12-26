import inspect
from collections.abc import Iterator

from fastapi.dependencies.models import Dependant
from fastapi.routing import iter_route_contexts

from src.main import app


def _everything_it_needs(dependant: Dependant) -> Iterator[Dependant]:
    for needed in dependant.dependencies:
        yield needed
        yield from _everything_it_needs(needed)


def test_every_route_commits_before_it_answers():
    """FastAPI ends a ``yield`` dependency after the answer is sent, unless its scope is "function". A commit
    that fails that late was already answered with 200, and the next request may still read the old row."""
    routes = [route for route in iter_route_contexts(app.routes) if hasattr(route, "dependant")]
    late = {
        route.path
        for route in routes
        for needed in _everything_it_needs(route.dependant)
        if inspect.isgeneratorfunction(needed.call) and needed.scope != "function"
    }
    assert len(routes) > 50
    assert late == set()
