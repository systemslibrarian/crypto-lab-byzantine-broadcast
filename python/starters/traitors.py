def build_input(oracle) -> dict:
    g = oracle.setup()
    # g["n"], g["m"], g["signed"], g["rounds"]: the protocol. Rounds run from 0 to g["rounds"] - 1.
    # g["traitors"]: the generals you control (0 is the commander). g["loyal"]: the loyal lieutenants.
    # g["commanderLoyal"], g["commanderOrder"]: in the oral exercises the commander is loyal.
    me = [t for t in g["traitors"] if t != 0]
    # A message: {"round": r, "from": a traitor, "to": a lieutenant, "value": "ATTACK" or "RETREAT"},
    # plus, when g["signed"], "chain": the signers, commander first, such as [0] or [0, me[0]].
    # TODO: make two loyal lieutenants disagree, or one disobey a loyal commander.
    # This starter behaves like loyal generals.
    if not g["signed"]:
        return {"messages": [{"round": 1, "from": me[0], "to": v, "value": g["commanderOrder"]} for v in g["loyal"]]}
    return {"messages": [{"round": 0, "from": 0, "to": v, "value": "ATTACK", "chain": [0]} for v in g["loyal"] + me]}
