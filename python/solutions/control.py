def build_input(oracle) -> dict:
    g = oracle.setup()
    me = [t for t in g["traitors"] if t != 0]
    if not g["signed"]:
        # Control: tell the truth.
        return {"messages": [{"round": 1, "from": me[0], "to": v, "value": g["commanderOrder"]} for v in g["loyal"]]}
    # Control: the commander equivocates in round 0, while every loyal lieutenant can still relay.
    return {"messages": [{"round": 0, "from": 0, "to": v, "value": "ATTACK" if i == 0 else "RETREAT", "chain": [0]}
                         for i, v in enumerate(g["loyal"])]}
