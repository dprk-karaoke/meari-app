import re

from flask import Blueprint, jsonify, request

from services.firestore import add_reservation, delete_reservation, list_reservations
from services.sqlite import get_song_info


reservations_bp = Blueprint("reservations", __name__, url_prefix="/reservations")


@reservations_bp.get("")
def get_reservations():
    return jsonify({"reservations": list_reservations()})


@reservations_bp.post("")
def create_reservation():
    data = request.get_json(silent=True)
    song_number = data.get("songNumber") if isinstance(data, dict) else None
    if not isinstance(song_number, str) or not re.fullmatch(r"[0-9]{4}", song_number):
        return jsonify({"error": "Expected a four-digit song number"}), 400
    if not get_song_info(song_number).get("songName"):
        return jsonify({"error": "Song not found"}), 404
    return jsonify({"id": add_reservation(song_number)}), 201


@reservations_bp.delete("/<reservation_id>")
def remove_reservation(reservation_id):
    if reservation_id in {".", ".."} or not delete_reservation(reservation_id):
        return jsonify({"error": "Reservation not found"}), 404
    return "", 204
