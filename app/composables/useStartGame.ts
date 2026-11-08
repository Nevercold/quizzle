/** Starts a live game for a quiz and opens the projector view. */
export function useStartGame() {
  const starting = ref<string | null>(null)
  const toast = useToast()

  async function startGame(quizId: string) {
    starting.value = quizId
    try {
      const res = await $fetch<{ id: string }>('/api/sessions', { method: 'POST', body: { quizId } })
      await navigateTo(`/host/${res.id}`)
    }
    catch (err) {
      toast.add({ title: errorMessage(err, 'Spiel konnte nicht gestartet werden'), color: 'error' })
    }
    finally {
      starting.value = null
    }
  }

  return { startGame, starting }
}
