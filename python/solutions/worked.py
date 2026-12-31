def build_input(oracle) -> dict:
    g = oracle.setup()
    me = [t for t in g["traitors"] if t != 0]  # the traitorous lieutenants
    if not g["signed"]:
        # Oral messages: every loyal lieutenant hears ATTACK from the loyal commander.
        # Tell each of them that the commander said RETREAT.
        return {"messages": [{"round": 1, "from": me[0], "to": v, "value": "RETREAT"} for v in g["loyal"]]}
    # Signed messages: a signed ATTACK that passes only through traitors and reaches ONE
    # loyal lieutenant as late as the chain allows - round len(me), signed by 0 then me.
    chain = [0] + me
    return {"messages": [{"round": len(me), "from": me[-1], "to": g["loyal"][0], "value": "ATTACK", "chain": chain}]}
