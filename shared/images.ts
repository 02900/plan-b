// The name of an image in a thread, as the server makes it: a random UUID and the extension
// of its real type. The server makes and checks the names; the CLI checks them before using
// one in a path.

export const IMAGE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|gif)$/;
