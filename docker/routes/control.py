from flask import Blueprint, jsonify, request
from services.firestore import (
    delete_reservation,
    delete_reservations_by_song_number,
    write_history,
)

control_bp = Blueprint("control", __name__)

@control_bp.route("/control/<controlname>", methods=["POST"])
def control_handler(controlname):
    valid_statuses = {"playStarted", "playEnded", "playAborted"}
    if controlname in valid_statuses:
        return handle_play_event(controlname)
    return jsonify({"error": "Unknown control name"}), 400


def handle_play_event(status):
    data = request.json
    songNumber = data.get("songNumber")
    pitch = data.get("pitch")
    reservation_id = data.get("reservationId")
    if reservation_id is not None and (
        not isinstance(reservation_id, str)
        or reservation_id in {"", ".", ".."}
        or "/" in reservation_id
    ):
        return jsonify({"error": "Invalid reservation ID"}), 400
    write_history(songNumber, pitch, status)

    if status == "playStarted" and songNumber:
        if reservation_id is None:
            delete_reservations_by_song_number(songNumber)
        else:
            delete_reservation(reservation_id, song_number=songNumber)

    return jsonify({"status": "ok"})
